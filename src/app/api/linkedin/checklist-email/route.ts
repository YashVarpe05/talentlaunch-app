import { NextResponse } from "next/server";
import { isApiUuid, readApiJson, withApiContract } from "@/lib/api-contract";
import { getAppOrigin } from "@/lib/app-url";
import {
  buildLinkedInCoachChecklistEmail,
  hasCompleteLinkedInCoachDecisions,
} from "@/lib/linkedin-coach-checklist";
import {
  claimLinkedInCoachEmailDelivery,
  finishLinkedInCoachEmailDelivery,
  getLatestLinkedInCoachAnalysisId,
  getLinkedInAnalysisById,
  markLinkedInCoachEmailProviderAttempt,
} from "@/lib/linkedin-repository";
import { resolveLinkedInEvidenceFreshness, type LinkedInEvidenceFreshness } from "@/lib/linkedin-evidence-freshness";
import { loadCurrentLinkedInEvidenceSnapshot } from "@/lib/linkedin-evidence-sources";
import { getVerifiedServerContact } from "@/lib/server-auth";
import { sendTransactionalEmail } from "@/lib/transactional-email";
import { requireFeature } from "@/lib/users";

export const runtime = "nodejs";

async function POSTHandler(request: Request) {
  const gate = await requireFeature("linkedin", request);
  if (gate.response) return gate.response;
  const body = await readApiJson(request, 2_048);
  const analysisId = typeof body.analysisId === "string" ? body.analysisId.trim() : "";
  if (!isApiUuid(analysisId)) {
    return NextResponse.json({ error: "A valid saved LinkedIn analysis is required." }, { status: 400 });
  }

  const [analysis, contact] = await Promise.all([
    getLinkedInAnalysisById(gate.user.id, analysisId),
    getVerifiedServerContact(),
  ]);
  if (!analysis) {
    return NextResponse.json({ error: "This LinkedIn analysis was not found." }, { status: 404 });
  }
  let currentSnapshot: Awaited<ReturnType<typeof loadCurrentLinkedInEvidenceSnapshot>>;
  let latestAnalysisId: string | null;
  try {
    [currentSnapshot, latestAnalysisId] = await Promise.all([
      loadCurrentLinkedInEvidenceSnapshot(gate.user.id, { strict: true }),
      getLatestLinkedInCoachAnalysisId(gate.user.id),
    ]);
  } catch {
    return NextResponse.json({
      error: "Current LinkedIn evidence could not be verified. No email was sent.",
      code: "LINKEDIN_FRESHNESS_UNAVAILABLE",
    }, { status: 503 });
  }
  if (!latestAnalysisId) {
    return NextResponse.json({
      error: "Current LinkedIn evidence could not be verified. No email was sent.",
      code: "LINKEDIN_FRESHNESS_UNAVAILABLE",
    }, { status: 503 });
  }
  const evidenceFreshness = resolveLinkedInEvidenceFreshness({
    storedSnapshot: analysis.evidenceSnapshot,
    currentSnapshot,
    analysisId,
    latestAnalysisId,
  });
  if (!evidenceFreshness.actionable) {
    return NextResponse.json({
      error: "Re-analyze with current evidence before emailing this LinkedIn checklist.",
      code: "LINKEDIN_ANALYSIS_NOT_CURRENT",
      evidenceFreshness,
    }, { status: 409 });
  }
  const expectedFingerprint = analysis.evidenceSnapshot?.fingerprint;
  if (!expectedFingerprint) {
    return NextResponse.json({
      error: "Current LinkedIn evidence could not be verified. No email was sent.",
      code: "LINKEDIN_FRESHNESS_UNAVAILABLE",
    }, { status: 503 });
  }
  if (!contact) {
    return NextResponse.json(
      { error: "Verify a primary account email before sending your checklist." },
      { status: 422 },
    );
  }
  if (!hasCompleteLinkedInCoachDecisions(analysis)) {
    return NextResponse.json(
      { error: "Review every LinkedIn Coach finding before emailing your checklist." },
      { status: 409 },
    );
  }

  const emailPreview = buildLinkedInCoachChecklistEmail({
    analysis,
    recipientName: contact.name,
    appOrigin: getAppOrigin(),
  });
  const claim = await claimLinkedInCoachEmailDelivery({
    userId: gate.user.id,
    analysisId,
    expectedFingerprint,
    recipient: contact.email,
    subject: emailPreview.subject,
  });
  if (claim.status === "delivered") {
    if (!claim.recipient) {
      return NextResponse.json(
        { error: "The checklist was sent, but its original recipient could not be confirmed." },
        { status: 503 },
      );
    }
    return NextResponse.json({
      delivered: true,
      alreadySent: true,
      email: claim.recipient,
      sentAt: claim.sentAt,
      delivery: analysis.coachEmailDelivery ?? {
        status: "delivered",
        attemptedAt: claim.sentAt ?? new Date().toISOString(),
        sentAt: claim.sentAt,
        recipient: claim.recipient,
      },
    });
  }
  if (claim.status === "processing") {
    return NextResponse.json(
      {
        error: "Your checklist email is already being sent. Check your inbox in a moment.",
        deliveryLocked: true,
      },
      { status: 409 },
    );
  }
  if (claim.status === "indeterminate") {
    return NextResponse.json(
      {
        error: "The email provider attempt requires operator reconciliation. This analysis cannot be retried automatically because that could duplicate the message.",
        deliveryLocked: true,
      },
      { status: 409 },
    );
  }
  if (claim.status === "exhausted") {
    return NextResponse.json(
      { error: "This checklist reached the safe email retry limit. Create a fresh analysis before sending again." },
      { status: 409 },
    );
  }
  if (claim.status === "incomplete") {
    return NextResponse.json(
      { error: "Review every LinkedIn Coach finding before emailing your checklist." },
      { status: 409 },
    );
  }
  if (claim.status === "stale") {
    let refreshedEvidenceFreshness: LinkedInEvidenceFreshness = {
      status: "unknown" as const,
      changedSources: [],
      actionable: false,
      reason: "freshness_check_unavailable" as const,
    };
    try {
      const [refreshedSnapshot, refreshedLatestId] = await Promise.all([
        loadCurrentLinkedInEvidenceSnapshot(gate.user.id, { strict: true }),
        getLatestLinkedInCoachAnalysisId(gate.user.id),
      ]);
      refreshedEvidenceFreshness = resolveLinkedInEvidenceFreshness({
        storedSnapshot: analysis.evidenceSnapshot,
        currentSnapshot: refreshedSnapshot,
        analysisId,
        latestAnalysisId: refreshedLatestId,
      });
      if (refreshedEvidenceFreshness.actionable) {
        refreshedEvidenceFreshness = {
          status: "unknown",
          changedSources: [],
          actionable: false,
          reason: "freshness_check_unavailable",
        };
      }
    } catch {
      // Keep the fail-closed fallback above.
    }
    return NextResponse.json({
      error: "Re-analyze with current evidence before emailing this LinkedIn checklist.",
      code: "LINKEDIN_ANALYSIS_NOT_CURRENT",
      evidenceFreshness: refreshedEvidenceFreshness,
    }, { status: 409 });
  }
  if (claim.status === "unavailable") {
    return NextResponse.json(
      { error: "Email delivery is unavailable until the notification schema is configured." },
      { status: 503 },
    );
  }

  const email = buildLinkedInCoachChecklistEmail({
    analysis: claim.analysis,
    recipientName: contact.name,
    appOrigin: getAppOrigin(),
  });
  const providerAttemptFenced = await markLinkedInCoachEmailProviderAttempt({
    userId: gate.user.id,
    analysisId,
    claimToken: claim.claimToken,
    expectedFingerprint,
  });
  if (!providerAttemptFenced) {
    return NextResponse.json(
      {
        error: "Email delivery could not be safely started. No message was sent.",
        deliveryLocked: true,
      },
      { status: 503 },
    );
  }
  const outcome = await sendTransactionalEmail({
    to: contact.email,
    subject: email.subject,
    text: email.text,
    html: email.html,
    idempotencyKey: `linkedin-coach-checklist:${analysisId}`,
  });
  if (outcome.status === "ambiguous") {
    return NextResponse.json(
      {
        error: "The email provider did not confirm delivery. This analysis is locked for operator reconciliation so TalentLaunch cannot duplicate the message.",
        delivery: null,
        deliveryLocked: true,
      },
      { status: 502 },
    );
  }
  const delivery = await finishLinkedInCoachEmailDelivery({
    userId: gate.user.id,
    analysisId,
    claimToken: claim.claimToken,
    expectedFingerprint,
    status: outcome.status,
    message: outcome.message,
    providerMessageId: outcome.providerMessageId,
  });
  if (!delivery) {
    return NextResponse.json(
      {
        error: outcome.status === "delivered"
          ? "The provider accepted the email, but TalentLaunch could not confirm durable delivery state. It will not retry automatically."
          : "Email delivery state could not be saved. TalentLaunch will not retry automatically.",
        delivery: null,
        deliveryLocked: true,
      },
      { status: 502 },
    );
  }
  if (outcome.status !== "delivered") {
    return NextResponse.json(
      { error: outcome.message, delivery },
      { status: outcome.status === "skipped" ? 503 : 502 },
    );
  }
  return NextResponse.json({
    delivered: true,
    alreadySent: false,
    email: contact.email,
    sentAt: delivery?.sentAt ?? new Date().toISOString(),
    delivery,
  });
}

export const POST = withApiContract(POSTHandler);
