import { randomUUID } from "node:crypto";
import { apiLogError, decodeApiOffsetCursor, encodeApiOffsetCursor, isApiUuid, parseApiPagination, readApiJson, withApiContract } from "@/lib/api-contract";
import { NextResponse } from "next/server";
import { after } from "next/server";
import { AiBusyError, analyzeLinkedIn, buildLinkedInCopyPolicy, buildLinkedInGeneratedProjectEvidenceContext } from "@/lib/ai";
import { requireFeature } from "@/lib/users";
import { checkDailyLimit, enforceDailyLimit } from "@/lib/usage";
import { MAX_UPLOAD_BYTES, MAX_TEXT_CHARS } from "@/lib/limits";
import { withAiRequestContext } from "@/lib/llm";
import { linkedInArchiveToProfileText } from "@/lib/linkedin-export";
import { extractLinkedInPdfText } from "@/lib/linkedin-pdf";
import { normalizeLinkedInUrl } from "@/lib/resume-links";
import { buildLinkedInIntelligence, buildLinkedInScoreBreakdown, toLinkedInIntelligenceProjection, withLinkedInCoachSuggestions, type LinkedInImportSource } from "@/lib/linkedin-intelligence";
import { buildLinkedInCoachDraftFromBaseResume } from "@/lib/linkedin-coach-draft";
import { buildCareerEvidenceGraph } from "@/lib/career-evidence";
import { resolveLinkedInEvidenceFreshness, withLinkedInEvidenceFreshness } from "@/lib/linkedin-evidence-freshness";
import { loadCurrentLinkedInEvidenceSnapshot, loadLinkedInEvidenceSources, snapshotLinkedInEvidenceSources } from "@/lib/linkedin-evidence-sources";
import {
  clearLinkedInAnalysis,
  getLatestLinkedInCoachAnalysisId,
  getLinkedInAnalysisById,
  LINKEDIN_RECOMMENDATION_STATUSES,
  listLinkedInAnalysisHistory,
  persistLinkedInAnalysis,
  updateLinkedInCoachStepProgress,
  updateLinkedInRecommendationProgress,
  type LinkedInCoachStepDecision,
  type LinkedInRecommendationStatus,
  type StoredLinkedInAnalysis,
} from "@/lib/linkedin-repository";
import { isLinkedInCoachStepDecision, normalizeLinkedInCoachStepSelection } from "@/lib/linkedin-coach-progress";
import { getAuthUserId } from "@/lib/server-auth";
import { isLocalPlaywrightRuntime } from "@/lib/runtime-mode";
import { refreshCareerMemoryInBackground } from "@/lib/career-memory-service";
import { analyzeLinkedInMediaUpload, analyzeLinkedInOfficialProfilePhoto, LinkedInMediaValidationError, MAX_LINKEDIN_MEDIA_BYTES } from "@/lib/linkedin-media";
import { getConnectedLinkedInOidcProfile } from "@/lib/linkedin-publishing";
import {
  downloadLinkedInUpload,
  isOwnedLinkedInUploadPath,
  removeLinkedInUploads,
  type DownloadedLinkedInUpload,
  type LinkedInUploadKind,
  type LinkedInUploadReference,
} from "@/lib/linkedin-upload-storage";

export const runtime = "nodejs";

const MAX_LINKEDIN_ARCHIVE_BYTES = 20 * 1024 * 1024;
const MAX_LINKEDIN_REQUEST_BYTES = 4 * 1024 * 1024;
const STAGED_UPLOAD_KINDS = new Set<LinkedInUploadKind>(["profile", "profile_photo", "banner"]);

type EvidenceUpload = {
  fileName: string;
  declaredMime: string;
  sizeBytes: number;
  bytes: () => Promise<Uint8Array>;
};

function cleanContextValue(value: string, maxLength: number): string {
  return value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function temporaryLinkedInAnalysis(result: StoredLinkedInAnalysis): StoredLinkedInAnalysis {
  return {
    ...result,
    analysisId: undefined,
  };
}

async function currentLinkedInAnalysisFreshness(userId: string, analysisId: string) {
  const analysis = await getLinkedInAnalysisById(userId, analysisId);
  if (!analysis) return { analysis: null, evidenceFreshness: null, available: true } as const;
  try {
    const [currentSnapshot, latestAnalysisId] = await Promise.all([
      loadCurrentLinkedInEvidenceSnapshot(userId, { strict: true }),
      getLatestLinkedInCoachAnalysisId(userId),
    ]);
    if (!latestAnalysisId) {
      return { analysis, evidenceFreshness: null, available: false } as const;
    }
    return {
      analysis,
      evidenceFreshness: resolveLinkedInEvidenceFreshness({
        storedSnapshot: analysis.evidenceSnapshot,
        currentSnapshot,
        analysisId,
        latestAnalysisId,
      }),
      available: true,
    } as const;
  } catch {
    return { analysis, evidenceFreshness: null, available: false } as const;
  }
}

function staleLinkedInMutationResponse(evidenceFreshness: NonNullable<Awaited<ReturnType<typeof currentLinkedInAnalysisFreshness>>["evidenceFreshness"]>) {
  return NextResponse.json({
    error: "Re-analyze with current evidence before changing this saved LinkedIn report.",
    code: "LINKEDIN_ANALYSIS_NOT_CURRENT",
    evidenceFreshness,
  }, { status: 409 });
}

function unavailableLinkedInFreshnessResponse() {
  return NextResponse.json({
    error: "Current LinkedIn evidence could not be verified. Try again before changing this report.",
    code: "LINKEDIN_FRESHNESS_UNAVAILABLE",
  }, { status: 503 });
}

async function staleLinkedInMutationAfterDatabaseFence(userId: string, analysisId: string) {
  const refreshed = await currentLinkedInAnalysisFreshness(userId, analysisId);
  if (refreshed.available && refreshed.analysis && refreshed.evidenceFreshness && !refreshed.evidenceFreshness.actionable) {
    return staleLinkedInMutationResponse(refreshed.evidenceFreshness);
  }
  return staleLinkedInMutationResponse({
    status: "unknown",
    changedSources: [],
    actionable: false,
    reason: "freshness_check_unavailable",
  });
}

function parseCompetencies(value: string): string[] {
  const seen = new Set<string>();
  return value.split(/[,\n;]+/).map((item) => cleanContextValue(item, 120)).filter((item) => {
    const key = item.toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function inlineEvidence(file: File): EvidenceUpload {
  return {
    fileName: file.name,
    declaredMime: file.type,
    sizeBytes: file.size,
    bytes: async () => new Uint8Array(await file.arrayBuffer()),
  };
}

function stagedEvidence(upload: DownloadedLinkedInUpload): EvidenceUpload {
  return {
    fileName: upload.fileName,
    declaredMime: upload.contentType,
    sizeBytes: upload.bytes.byteLength,
    bytes: async () => upload.bytes,
  };
}

function parseStagedUploadReferences(form: FormData, userId: string): LinkedInUploadReference[] {
  const raw = form.get("stagedUploads");
  if (raw === null || raw === "") return [];
  if (typeof raw !== "string" || raw.length > 2_048) throw new Error("invalid staged upload references");
  const parsed = JSON.parse(raw) as unknown;
  if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > 3) throw new Error("invalid staged upload references");
  const references = parsed.map((item): LinkedInUploadReference => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("invalid staged upload reference");
    const record = item as Record<string, unknown>;
    if (Object.keys(record).some((key) => key !== "kind" && key !== "objectPath")) throw new Error("invalid staged upload reference");
    if (typeof record.kind !== "string" || !STAGED_UPLOAD_KINDS.has(record.kind as LinkedInUploadKind)) throw new Error("invalid staged upload kind");
    if (typeof record.objectPath !== "string" || !isOwnedLinkedInUploadPath(userId, record.kind as LinkedInUploadKind, record.objectPath)) {
      throw new Error("invalid staged upload ownership");
    }
    return { kind: record.kind as LinkedInUploadKind, objectPath: record.objectPath };
  });
  if (new Set(references.map((reference) => reference.kind)).size !== references.length) throw new Error("duplicate staged upload kind");
  return references;
}

async function POSTHandler(req: Request) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;

  const declaredLengthHeader = req.headers.get("content-length");
  const declaredLength = Number(declaredLengthHeader);
  if (
    !declaredLengthHeader
    || !Number.isSafeInteger(declaredLength)
    || declaredLength < 1
  ) {
    return NextResponse.json({ error: "LinkedIn analysis requests require a bounded content length." }, { status: 411 });
  }
  if (declaredLength > MAX_LINKEDIN_REQUEST_BYTES) {
    return NextResponse.json({ error: "LinkedIn analysis request too large." }, { status: 413 });
  }
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Expected a multipart LinkedIn analysis request." }, { status: 400 });
  let stagedReferences: LinkedInUploadReference[];
  try {
    stagedReferences = parseStagedUploadReferences(form, gate.user.id);
  } catch {
    return NextResponse.json({ error: "The private upload references are invalid or expired." }, { status: 400 });
  }
  const file = form.get("profile");
  const manualProfileText = String(form.get("manualProfileText") ?? "").trim();
  const profileUrlRaw = String(form.get("profileUrl") ?? "").trim();
  const targetPositionRaw = String(form.get("targetPosition") ?? "").trim();
  const competenciesRaw = String(form.get("competencies") ?? "").trim();
  const baseResumeDraftRaw = String(form.get("useBaseResumeDraft") ?? "").trim();
  const useBaseResumeDraft = baseResumeDraftRaw === "true";
  const profilePhotoFile = form.get("profilePhoto");
  const bannerFile = form.get("bannerImage");
  const stagedKinds = new Set(stagedReferences.map((reference) => reference.kind));

  const inlineProfile = file instanceof File && file.size > 0 ? inlineEvidence(file) : null;
  const inlineProfilePhoto = profilePhotoFile instanceof File && profilePhotoFile.size > 0 ? inlineEvidence(profilePhotoFile) : null;
  const inlineBanner = bannerFile instanceof File && bannerFile.size > 0 ? inlineEvidence(bannerFile) : null;
  if (inlineProfile && stagedKinds.has("profile")) {
    return NextResponse.json({ error: "Provide one LinkedIn profile upload source." }, { status: 400 });
  }
  if ((inlineProfilePhoto && stagedKinds.has("profile_photo")) || (inlineBanner && stagedKinds.has("banner"))) {
    return NextResponse.json({ error: "Provide only one upload for each LinkedIn image." }, { status: 400 });
  }
  if (baseResumeDraftRaw && baseResumeDraftRaw !== "true" && baseResumeDraftRaw !== "false") {
    return NextResponse.json({ error: "The LinkedIn evidence source is invalid." }, { status: 400 });
  }
  if (useBaseResumeDraft && (inlineProfile || stagedKinds.has("profile") || manualProfileText)) {
    return NextResponse.json({ error: "Choose either a Base Resume draft or current LinkedIn profile evidence." }, { status: 400 });
  }
  if (!inlineProfile && !stagedKinds.has("profile") && !manualProfileText && !useBaseResumeDraft) {
    return NextResponse.json({ error: "Upload your LinkedIn data-export ZIP or text-based profile PDF, or enter your current profile sections." }, { status: 400 });
  }
  if (manualProfileText.length > MAX_TEXT_CHARS) return NextResponse.json({ error: "Manual LinkedIn profile text is too large." }, { status: 413 });
  if (targetPositionRaw.length > 120) return NextResponse.json({ error: "Target position must be 120 characters or fewer." }, { status: 400 });
  if (competenciesRaw.length > 1_000) return NextResponse.json({ error: "Target competencies are too long." }, { status: 400 });

  const targetPosition = cleanContextValue(targetPositionRaw, 120) || null;
  const competencies = parseCompetencies(competenciesRaw);
  if (competencies.length > 12) return NextResponse.json({ error: "Add no more than 12 target competencies." }, { status: 400 });
  if (competencies.some((item) => item.length > 60)) return NextResponse.json({ error: "Each target competency must be 60 characters or fewer." }, { status: 400 });

  if (inlineProfile) {
    const isArchive = inlineProfile.fileName.toLowerCase().endsWith(".zip")
      || inlineProfile.declaredMime === "application/zip"
      || inlineProfile.declaredMime === "application/x-zip-compressed";
    const isPdf = inlineProfile.fileName.toLowerCase().endsWith(".pdf") || inlineProfile.declaredMime === "application/pdf";
    if (!isArchive && !isPdf) return NextResponse.json({ error: "Upload a LinkedIn data-export ZIP or profile PDF." }, { status: 400 });
    const maxBytes = isArchive ? MAX_LINKEDIN_ARCHIVE_BYTES : MAX_UPLOAD_BYTES;
    if (inlineProfile.sizeBytes > maxBytes) return NextResponse.json({ error: `File too large (max ${isArchive ? 20 : 5} MB).` }, { status: 413 });
  }
  for (const [label, image] of [["Profile photo", inlineProfilePhoto], ["Banner", inlineBanner]] as const) {
    if (image && image.sizeBytes > MAX_LINKEDIN_MEDIA_BYTES) {
      return NextResponse.json({ error: `${label} must be 8 MB or smaller.` }, { status: 413 });
    }
  }

  const profileUrl = profileUrlRaw ? normalizeLinkedInUrl(profileUrlRaw) : null;
  if (profileUrlRaw && !profileUrl) {
    return NextResponse.json({ error: "LinkedIn URL must look like linkedin.com/in/your-name." }, { status: 400 });
  }
  if (useBaseResumeDraft && !profileUrl) {
    return NextResponse.json({ error: "Add your LinkedIn profile URL to start the coach." }, { status: 400 });
  }
  if (useBaseResumeDraft && !targetPosition) {
    return NextResponse.json({ error: "Add the position you want the LinkedIn coach to target." }, { status: 400 });
  }
  if (useBaseResumeDraft && competencies.length < 1) {
    return NextResponse.json({ error: "Add at least one competency you want the coach to emphasize." }, { status: 400 });
  }

  const preflightLimited = await checkDailyLimit(gate.user.id, gate.user.current_plan, "linkedin_analyze");
  if (preflightLimited) return preflightLimited;

  const stagedDownloads = new Map<LinkedInUploadKind, DownloadedLinkedInUpload>();
  let stagedDownloadError: "missing" | "unavailable" | null = null;
  if (stagedReferences.length) {
    try {
      for (const reference of stagedReferences) {
        const downloaded = await downloadLinkedInUpload(gate.user.id, reference.kind, reference.objectPath);
        if (!downloaded) {
          stagedDownloadError = "missing";
          break;
        }
        stagedDownloads.set(reference.kind, downloaded);
      }
    } catch (error) {
      stagedDownloadError = "unavailable";
      apiLogError(req, "linkedin.staged_upload_download_failed", error);
    } finally {
      try {
        await removeLinkedInUploads(gate.user.id, stagedReferences);
      } catch (error) {
        apiLogError(req, "linkedin.staged_upload_cleanup_failed", error);
      }
    }
  }
  if (stagedDownloadError) {
    return NextResponse.json(
      { error: stagedDownloadError === "missing" ? "A private upload is incomplete or expired. Select the files and try again." : "Private evidence storage is temporarily unavailable." },
      { status: stagedDownloadError === "missing" ? 400 : 503 },
    );
  }
  const stagedProfile = stagedDownloads.get("profile");
  const profileUpload = inlineProfile ?? (stagedProfile ? stagedEvidence(stagedProfile) : null);
  const hasFile = Boolean(profileUpload);
  const archiveUpload = Boolean(profileUpload && (profileUpload.fileName.toLowerCase().endsWith(".zip") || profileUpload.declaredMime === "application/zip" || profileUpload.declaredMime === "application/x-zip-compressed"));
  const pdfUpload = Boolean(profileUpload && (profileUpload.fileName.toLowerCase().endsWith(".pdf") || profileUpload.declaredMime === "application/pdf"));
  if (!hasFile && !manualProfileText && !useBaseResumeDraft) return NextResponse.json({ error: "Upload your LinkedIn data-export ZIP or text-based profile PDF, or enter your current profile sections." }, { status: 400 });
  if (hasFile && !archiveUpload && !pdfUpload) return NextResponse.json({ error: "Upload a LinkedIn data-export ZIP or profile PDF." }, { status: 400 });
  if (profileUpload) {
    const maxBytes = archiveUpload ? MAX_LINKEDIN_ARCHIVE_BYTES : MAX_UPLOAD_BYTES;
    if (profileUpload.sizeBytes > maxBytes) return NextResponse.json({ error: `File too large (max ${archiveUpload ? 20 : 5} MB).` }, { status: 413 });
  }

  const stagedProfilePhoto = stagedDownloads.get("profile_photo");
  const stagedBanner = stagedDownloads.get("banner");
  const profilePhoto = inlineProfilePhoto ?? (stagedProfilePhoto ? stagedEvidence(stagedProfilePhoto) : null);
  const bannerImage = inlineBanner ?? (stagedBanner ? stagedEvidence(stagedBanner) : null);
  for (const [label, image] of [["Profile photo", profilePhoto], ["Banner", bannerImage]] as const) {
    if (image && image.sizeBytes > MAX_LINKEDIN_MEDIA_BYTES) {
      return NextResponse.json({ error: `${label} must be 8 MB or smaller.` }, { status: 413 });
    }
  }

  let evidenceSources: Awaited<ReturnType<typeof loadLinkedInEvidenceSources>>;
  try {
    evidenceSources = await loadLinkedInEvidenceSources(gate.user.id, { strict: true });
  } catch (error) {
    apiLogError(req, "linkedin.evidence_sources_unavailable", error);
    return NextResponse.json({
      error: "Career evidence is temporarily unavailable. No LinkedIn analysis was created.",
      code: "LINKEDIN_EVIDENCE_UNAVAILABLE",
    }, { status: 503 });
  }
  const {
    baseResume,
    resumeDocument,
    githubScan,
    generatedProjects,
    portfolio,
    applicationJobDescriptions,
  } = evidenceSources;
  const evidenceSnapshot = snapshotLinkedInEvidenceSources(gate.user.id, evidenceSources);
  const applicationEvidence = applicationJobDescriptions.map((application) => ({
    ...application,
    status: "saved",
  }));
  if (useBaseResumeDraft && !resumeDocument) {
    return NextResponse.json(
      { error: "Create or refresh your Base Resume before starting an instant URL-first LinkedIn plan." },
      { status: 422 },
    );
  }

  let profileText: string;
  let source: LinkedInImportSource;
  let sourceDetails: StoredLinkedInAnalysis["sourceDetails"] = null;
  try {
    if (useBaseResumeDraft) {
      profileText = buildLinkedInCoachDraftFromBaseResume(resumeDocument!);
      source = "base_resume_draft";
      sourceDetails = {
        positions: resumeDocument?.experience?.length ?? 0,
        skills: resumeDocument?.skills?.length ?? 0,
        education: resumeDocument?.education?.length ?? 0,
        projects: resumeDocument?.projects?.length ?? 0,
        certifications: resumeDocument?.certifications?.length ?? 0,
        filesUsed: ["Current Base Resume — planning draft, not a fetched LinkedIn profile"],
      };
    } else if (!hasFile) {
      profileText = manualProfileText;
      source = "manual";
    } else if (archiveUpload) {
      const archive = await linkedInArchiveToProfileText(await profileUpload!.bytes());
      profileText = archive.profileText;
      sourceDetails = { ...archive.counts, filesUsed: archive.filesUsed };
      source = "data_export";
    } else {
      profileText = await extractLinkedInPdfText(await profileUpload!.bytes(), {
        originalName: profileUpload!.fileName,
        declaredMime: profileUpload!.declaredMime,
      });
      sourceDetails = { filesUsed: ["LinkedIn profile PDF"] };
      source = "pdf";
    }
  } catch {
    return NextResponse.json(
      { error: archiveUpload ? "Couldn't read that LinkedIn data export." : pdfUpload ? "Couldn't read that PDF." : "Couldn't read those profile details." },
      { status: 400 },
    );
  }

  let profilePhotoAssessment: Awaited<ReturnType<typeof analyzeLinkedInMediaUpload>> | null = null;
  let bannerAssessment: Awaited<ReturnType<typeof analyzeLinkedInMediaUpload>> | null = null;
  try {
    profilePhotoAssessment = profilePhoto
      ? await analyzeLinkedInMediaUpload({
          kind: "profile_photo",
          declaredMime: profilePhoto.declaredMime,
          bytes: await profilePhoto.bytes(),
        })
      : null;
    bannerAssessment = bannerImage
      ? await analyzeLinkedInMediaUpload({
          kind: "banner",
          declaredMime: bannerImage.declaredMime,
          bytes: await bannerImage.bytes(),
        })
      : null;
  } catch (error) {
    if (error instanceof LinkedInMediaValidationError) {
      return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return NextResponse.json({ error: "Couldn't inspect the supplied LinkedIn image." }, { status: 400 });
  }
  if (profileUrl && !profileText.toLowerCase().includes(profileUrl.toLowerCase())) {
    profileText = `${profileText.trim()}\n\nContact\n${profileUrl}\n`;
  }
  if (profileText.length > MAX_TEXT_CHARS) {
    return NextResponse.json({ error: "LinkedIn profile content is too large to analyze safely." }, { status: 413 });
  }
  if (profileText.replace(/\s/g, "").length < 50) {
    return NextResponse.json(
      {
        error: source === "manual"
          ? "Paste enough profile detail to analyze your headline, About, experience, and skills."
          : archiveUpload
            ? "That data export does not contain enough profile information."
            : "That PDF contains too little selectable text. Upload your LinkedIn data-export ZIP, print your own profile to a text-based PDF, or use guided manual capture. Screenshot-only PDFs cannot be analyzed.",
      },
      { status: 400 },
    );
  }

  const limited = await enforceDailyLimit(gate.user.id, gate.user.current_plan, "linkedin_analyze");
  if (limited) return limited;

  if (!profilePhotoAssessment) {
    try {
      const connectedProfile = await getConnectedLinkedInOidcProfile(gate.user.id);
      if (connectedProfile?.pictureUrl) {
        profilePhotoAssessment = await analyzeLinkedInOfficialProfilePhoto(connectedProfile.pictureUrl);
      }
    } catch {
      // The connected photo is an optional enhancement. Profile evidence remains analyzable
      // when LinkedIn revokes a token or asset URL, or returns a rendition we cannot inspect safely.
    }
  }
  const mediaEvidence: Parameters<typeof buildLinkedInIntelligence>[0]["mediaEvidence"] = {
    profilePhoto: profilePhotoAssessment,
    banner: bannerAssessment,
  };
  if (profilePhotoAssessment || bannerAssessment) {
    sourceDetails = {
      ...(sourceDetails ?? {}),
      mediaInputs: [
        ...(profilePhotoAssessment ? ["profile_photo" as const] : []),
        ...(bannerAssessment ? ["banner" as const] : []),
      ],
    };
  }

  try {
    const intelligence = buildLinkedInIntelligence({
      profileText,
      profileUrl,
      source,
      resumeDocument,
      githubScan,
      generatedProjects,
      applications: applicationEvidence,
      portfolio,
      targetPosition,
      competencies,
      mediaEvidence,
    });
    const githubEvidence = githubScan
      ? JSON.stringify({
          topLanguages: githubScan.topLanguages,
          featuredRepos: githubScan.featuredRepos.map((repo) => ({ name: repo.name, description: repo.description, language: repo.language })),
        })
      : "";
    const coachSkills = intelligence.coach?.steps.find((step) => step.id === "skills")?.presentation;
    const canonicalSkillItems = coachSkills?.kind === "skills-evidence" ? coachSkills.items ?? [] : [];
    const independentlySupportedSkills = canonicalSkillItems
      .filter((item) => item.status === "supported" || item.status === "verified")
      .map((item) => item.claim);
    const independentlyVerifiedSkills = canonicalSkillItems
      .filter((item) => item.status === "verified")
      .map((item) => item.claim);
    const generatedProjectEvidence = buildLinkedInGeneratedProjectEvidenceContext(canonicalSkillItems);
    const careerEvidenceGraph = resumeDocument
      ? buildCareerEvidenceGraph({
          document: resumeDocument,
          github: githubScan,
          linkedin: intelligence,
          applications: applicationEvidence,
          generatedProjects,
          portfolio,
          generatedAt: intelligence.generatedAt,
        })
      : null;
    const copyPolicy = buildLinkedInCopyPolicy({
      comparisons: intelligence.comparison,
      claims: careerEvidenceGraph?.claims ?? [],
    });
    const deterministicContext = JSON.stringify({
      score: intelligence.overallScore,
      sourceConfidence: intelligence.confidence,
      corroboration: intelligence.corroboration,
      profile: {
        headline: intelligence.profile.headline,
        about: intelligence.profile.about,
        skills: intelligence.profile.skills.slice(0, 40),
        sections: Object.fromEntries(Object.entries(intelligence.profile.sections).map(([key, value]) => [key, {
          present: value.present,
          count: value.count,
          evidence: value.evidence,
        }])),
      },
      scoreEvidence: intelligence.scores.map((item) => ({ id: item.id, score: item.score, evidence: item.evidence })),
      skillEvidence: intelligence.skills,
      inspectableEvidenceMissingKeywords: intelligence.targetKeywords.missing,
      crossSourceSkillEvidence: coachSkills?.kind === "skills-evidence" ? coachSkills : null,
      differencesRequiringReview: intelligence.comparison.slice(0, 12),
      prioritizedRecommendations: intelligence.recommendations.slice(0, 8),
      copyPolicy,
      baseResume: resumeDocument ? {
        summary: resumeDocument.summary?.text ?? null,
        skills: (resumeDocument.skills ?? []).map((skill) => skill.displayName).slice(0, 40),
        experience: (resumeDocument.experience ?? []).slice(0, 8).map((item) => ({
          role: item.role,
          organization: item.organization,
          dates: item.dateRange?.display ?? null,
          evidence: item.bullets.map((bullet) => bullet.text).slice(0, 4),
        })),
        projects: (resumeDocument.projects ?? []).slice(0, 8).map((item) => ({
          name: item.name,
          description: item.description,
          technologies: item.technologies,
          evidence: item.bullets.map((bullet) => bullet.text).slice(0, 3),
        })),
      } : null,
      github: githubScan ? JSON.parse(githubEvidence) : null,
      generatedProjects: generatedProjectEvidence,
      portfolio: portfolio ? {
        url: portfolio.url,
        skills: portfolio.evidence.skills.slice(0, 40),
        projects: portfolio.evidence.projects.slice(0, 12).map((project) => ({
          name: project.name,
          technologies: project.technologies,
          sourceUrl: project.sourceUrl,
        })),
      } : null,
    });
    const result = await withAiRequestContext(gate.user.id, () => analyzeLinkedIn({
      profileText,
      resumeText: baseResume?.resume_text ?? "",
      resumeRole: resumeDocument?.experience?.[0]?.role ?? undefined,
      githubEvidence,
      deterministicScore: intelligence.overallScore,
      deterministicBreakdown: buildLinkedInScoreBreakdown(intelligence),
      deterministicContext,
      independentlySupportedSkills,
      independentlyVerifiedSkills,
      copyPolicy,
      profileSource: source,
      targetPosition: targetPosition ?? undefined,
      targetCompetencies: competencies,
    }));
    const enrichedIntelligence = withLinkedInCoachSuggestions(intelligence, profileText, {
      headline: result.suggested_headline,
      about: result.suggested_about,
      headlineOptions: result.headline_options,
      aboutOptions: result.about_options,
      experienceRewrites: result.experience_rewrites,
    });
    const analysisId = randomUUID();
    const persistedResult: StoredLinkedInAnalysis = {
      ...result,
      analysisId,
      analyzedAt: enrichedIntelligence.generatedAt,
      evidenceSnapshot,
      source,
      sourceDetails,
      targetRole: targetPosition,
      targetCompetencies: competencies,
      intelligence: enrichedIntelligence,
    };
    const userId = gate.user.id;
    let persistenceOutcome = { reportSaved: false, projectionSynced: false };
    let persistenceError: unknown = null;
    try {
      persistenceOutcome = await persistLinkedInAnalysis({
        analysisId,
        userId,
        baseResumeVersionId: baseResume?.resume_version_id ?? null,
        profileUrl: intelligence.profile.profileUrl,
        result: persistedResult,
        projection: toLinkedInIntelligenceProjection(enrichedIntelligence),
      });
    } catch (error) {
      persistenceError = error;
    }
    if (!persistenceOutcome.reportSaved) {
      apiLogError(
        req,
        "linkedin.history_persist_failed",
        persistenceError ?? new Error("LinkedIn analysis storage is unavailable."),
      );
    } else if (!persistenceOutcome.projectionSynced) {
      apiLogError(req, "linkedin.projection_persist_failed", new Error("LinkedIn analysis projections were not fully synchronized."));
    }
    if (persistenceOutcome.reportSaved && source !== "base_resume_draft") {
      after(async () => {
        try {
          await refreshCareerMemoryInBackground(userId);
        } catch (error) {
          apiLogError(req, "linkedin.career_refresh_failed", error);
        }
      });
    }
    const responseResult = persistenceOutcome.reportSaved
      ? persistedResult
      : temporaryLinkedInAnalysis(persistedResult);
    let responseCurrentSnapshot: Awaited<ReturnType<typeof loadCurrentLinkedInEvidenceSnapshot>> | null = null;
    let responseLatestAnalysisId: string | null = persistenceOutcome.reportSaved ? analysisId : null;
    try {
      [responseCurrentSnapshot, responseLatestAnalysisId] = await Promise.all([
        loadCurrentLinkedInEvidenceSnapshot(userId, { strict: true }),
        persistenceOutcome.reportSaved
          ? getLatestLinkedInCoachAnalysisId(userId)
          : Promise.resolve(null),
      ]);
      if (persistenceOutcome.reportSaved && !responseLatestAnalysisId && isLocalPlaywrightRuntime()) {
        responseLatestAnalysisId = analysisId;
      }
    } catch {
      responseCurrentSnapshot = null;
    }
    return NextResponse.json(withLinkedInEvidenceFreshness(
      responseResult,
      responseCurrentSnapshot,
      responseLatestAnalysisId,
    ));
  } catch (e) {
    if (e instanceof AiBusyError) {
      return NextResponse.json({ error: e.message }, { status: 503 });
    }
    apiLogError(req, "linkedin.analysis_failed", e);
    return NextResponse.json({ error: "Analysis service is unavailable — try again." }, { status: 502 });
  }
}

export const POST = withApiContract(POSTHandler);

async function GETHandler(req: Request) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;
  const { limit, cursor } = parseApiPagination(req, { limit: 6, maxLimit: 20 });
  const offset = decodeApiOffsetCursor(cursor);
  const [rows, currentSnapshot, latestAnalysisId] = await Promise.all([
    listLinkedInAnalysisHistory(gate.user.id, limit + 1, offset),
    loadCurrentLinkedInEvidenceSnapshot(gate.user.id, { strict: true }).catch(() => null),
    getLatestLinkedInCoachAnalysisId(gate.user.id),
  ]);
  const history = rows.slice(0, limit).map((analysis) => withLinkedInEvidenceFreshness(
    analysis,
    currentSnapshot,
    latestAnalysisId,
  ));
  return NextResponse.json({
    history,
    nextCursor: rows.length > limit ? encodeApiOffsetCursor(offset + limit) : null,
  });
}

export const GET = withApiContract(GETHandler);

async function PATCHHandler(req: Request) {
  const gate = await requireFeature("linkedin", req);
  if (gate.response) return gate.response;
  const body = await readApiJson(req, 4_096);
  const analysisId = typeof body.analysisId === "string" ? body.analysisId.trim() : "";
  const coachStepId = typeof body.coachStepId === "string" ? body.coachStepId.trim() : "";
  const decisionValue = typeof body.decision === "string" ? body.decision.trim() : null;
  const decision: LinkedInCoachStepDecision | null = isLinkedInCoachStepDecision(decisionValue)
    ? decisionValue
    : null;
  const selection = normalizeLinkedInCoachStepSelection(body.selection);
  if (coachStepId || decision) {
    if (
      !isApiUuid(analysisId)
      || !coachStepId
      || coachStepId.length > 120
      || !decision
      || selection == null
    ) {
      return NextResponse.json(
        { error: "Valid analysisId, coachStepId, and decision are required." },
        { status: 400 },
      );
    }
    const currentAnalysis = await currentLinkedInAnalysisFreshness(gate.user.id, analysisId);
    if (!currentAnalysis.available) return unavailableLinkedInFreshnessResponse();
    if (!currentAnalysis.analysis || !currentAnalysis.evidenceFreshness) {
      return NextResponse.json({ error: "LinkedIn analysis, step, or decision was not found." }, { status: 404 });
    }
    if (!currentAnalysis.evidenceFreshness.actionable) {
      return staleLinkedInMutationResponse(currentAnalysis.evidenceFreshness);
    }
    const expectedFingerprint = currentAnalysis.analysis.evidenceSnapshot?.fingerprint;
    if (!expectedFingerprint) return unavailableLinkedInFreshnessResponse();
    const coachStepUpdate = await updateLinkedInCoachStepProgress({
      userId: gate.user.id,
      analysisId,
      expectedFingerprint,
      stepId: coachStepId,
      decision,
      selection,
    });
    if (coachStepUpdate?.status === "locked") {
      return NextResponse.json(
        { error: "This checklist was already sent or is being sent, so its saved decisions are locked." },
        { status: 409 },
      );
    }
    if (coachStepUpdate?.status === "upgrade_required") {
      return NextResponse.json(
        { error: "LinkedIn coach selections are not enabled in the database yet. Apply the latest Supabase migration and try again." },
        { status: 503 },
      );
    }
    if (coachStepUpdate?.status === "stale") {
      return staleLinkedInMutationAfterDatabaseFence(gate.user.id, analysisId);
    }
    if (!coachStepUpdate) {
      return NextResponse.json({ error: "LinkedIn analysis, step, or decision was not found." }, { status: 404 });
    }
    return NextResponse.json({ coachStepProgress: coachStepUpdate.progress });
  }
  const recommendationId = typeof body.recommendationId === "string" ? body.recommendationId.trim() : "";
  const status = typeof body.status === "string" ? body.status.trim() as LinkedInRecommendationStatus : null;
  if (!isApiUuid(analysisId) || !recommendationId || recommendationId.length > 120 || !status || !LINKEDIN_RECOMMENDATION_STATUSES.includes(status)) {
    return NextResponse.json({ error: "Valid analysisId, recommendationId, and status are required." }, { status: 400 });
  }
  const currentAnalysis = await currentLinkedInAnalysisFreshness(gate.user.id, analysisId);
  if (!currentAnalysis.available) return unavailableLinkedInFreshnessResponse();
  if (!currentAnalysis.analysis || !currentAnalysis.evidenceFreshness) {
    return NextResponse.json({ error: "LinkedIn analysis or recommendation was not found." }, { status: 404 });
  }
  if (!currentAnalysis.evidenceFreshness.actionable) {
    return staleLinkedInMutationResponse(currentAnalysis.evidenceFreshness);
  }
  const expectedFingerprint = currentAnalysis.analysis.evidenceSnapshot?.fingerprint;
  if (!expectedFingerprint) return unavailableLinkedInFreshnessResponse();
  const progressUpdate = await updateLinkedInRecommendationProgress({
    userId: gate.user.id,
    analysisId,
    expectedFingerprint,
    recommendationId,
    status,
  });
  if (progressUpdate?.status === "stale") {
    return staleLinkedInMutationAfterDatabaseFence(gate.user.id, analysisId);
  }
  if (!progressUpdate) return NextResponse.json({ error: "LinkedIn analysis or recommendation was not found." }, { status: 404 });
  return NextResponse.json({ progress: progressUpdate.progress });
}

export const PATCH = withApiContract(PATCHHandler);

async function DELETEHandler() {
  const userId = await getAuthUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await clearLinkedInAnalysis(userId);
  return NextResponse.json({ cleared: true });
}

export const DELETE = withApiContract(DELETEHandler);
