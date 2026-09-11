import type { ResumeReport, ScoreConfidence } from "./resume-checker";
import type { ResumeIntelligenceReport } from "./resume-intelligence-types";

function confidenceBand(value: number): ScoreConfidence {
  return value >= 0.8 ? "high" : value >= 0.6 ? "medium" : "low";
}

type ReportAction = ResumeReport["summary"]["editorHints"][number];

/**
 * Keep the advice, drop the figure.
 *
 * A passing check already reports "No score change", which is true. A failing
 * one reported a number from a scale this merge discards, so it is replaced
 * with what the product can actually stand behind.
 */
function withUnpricedImpact(action: ReportAction): ReportAction {
  if (action.expectedImpact.maxPoints === 0) return action;
  return {
    ...action,
    expectedImpact: {
      minPoints: 0,
      maxPoints: 0,
      label: "Re-analyze to see the score change",
    },
  };
}

export function applyResumeIntelligence(report: ResumeReport, intelligence: ResumeIntelligenceReport): ResumeReport {
  const categoryMap = new Map(intelligence.categoryScores.map((category) => [category.categoryId, category]));
  const categoryNames = new Map(intelligence.categoryScores.map((category) => [category.categoryId, category.name]));
  const legacyCategoryMap: Record<string, string> = {
    content: "content_writing",
    sections: "structure_completeness",
    ats_essentials: "ats_interoperability",
    seniority: "career_narrative",
  };
  const categories = report.categories.map((category) => {
    const modern = categoryMap.get(legacyCategoryMap[category.id]);
    // Anything this map does not reach keeps its checks but stops advertising a
    // score. The overall number below comes wholly from the intelligence
    // engine, so clearing issues in an unmapped category cannot move it, and
    // showing a percentage next to it promises otherwise.
    if (modern?.score == null) return { ...category, contributesToScore: false };
    return {
      ...category,
      contributesToScore: true,
      score: Math.round(modern.score),
      confidence: confidenceBand(modern.confidence),
      rationale: `${modern.name}: ${modern.factorIds.length} versioned factors, ${Math.round(modern.coverage * 100)}% evidence coverage.`,
    };
  });
  const priorityActions = intelligence.recommendations.slice(0, 6).map((recommendation) => ({
    id: recommendation.recommendationId,
    title: recommendation.title,
    category: categoryNames.get(recommendation.categoryId) ?? recommendation.categoryId,
    status: recommendation.severity === "critical" || recommendation.severity === "high" ? "fail" as const : "warning" as const,
    detail: recommendation.expectedUserValue,
    fix: recommendation.action,
    priority: recommendation.severity === "critical" || recommendation.severity === "high" ? "high" as const : recommendation.severity === "medium" ? "medium" as const : "low" as const,
    why: recommendation.expectedUserValue,
    evidence: recommendation.evidenceTarget?.quote ?? undefined,
    expectedImpact: {
      minPoints: recommendation.expectedMechanicalDelta.min,
      maxPoints: recommendation.expectedMechanicalDelta.max,
      label: `Estimated +${recommendation.expectedMechanicalDelta.min}-${recommendation.expectedMechanicalDelta.max} points`,
    },
  }));
  const score = intelligence.overallScore.value;
  const verdict = score == null ? "high_risk" as const : score >= 85 ? "launch_ready" as const : score >= 72 ? "strong" as const : score >= 55 ? "needs_work" as const : "high_risk" as const;
  return {
    ...report,
    overallScore: intelligence.overallScore.value == null ? report.overallScore : Math.round(intelligence.overallScore.value),
    categories,
    summary: {
      ...report.summary,
      verdict,
      headline: score == null
        ? "Resume Quality score withheld pending review"
        : verdict === "launch_ready" ? "Launch-ready resume under the selected profile"
          : verdict === "strong" ? "Strong resume with focused evidence improvements"
            : verdict === "needs_work" ? "Resume needs focused evidence improvements"
              : "Resolve the highest-impact resume issues before applying",
      narrative: score == null
        ? `A numeric score would be misleading: ${intelligence.overallScore.withholdingReasons.join(", ")}. Review parser confidence and evidence coverage first.`
        : `${intelligence.categoryScores.length} fixed-weight categories were evaluated with ${Math.round(intelligence.overallScore.coverage * 100)}% profile coverage and ${Math.round(intelligence.overallScore.confidence * 100)}% analysis confidence.`,
      priorityActions,
      quickWins: priorityActions.filter((action) => intelligence.recommendations.find((recommendation) => recommendation.recommendationId === action.id)?.effort === "under_5_min").slice(0, 5),
      // Editor hints keep their wording but lose their arithmetic. They are
      // built by estimatedImpactForCheck from CATEGORY_META weights, which is
      // the scale the checker's own overall score used — and that score is
      // discarded three lines above. Only priorityActions and quickWins are
      // rebuilt from intelligence, so the hints were the one place still
      // quoting "Estimated +3-6 points" against a number those weights no
      // longer produce. Promising a figure the score will not honour is worse
      // than promising none.
      editorHints: report.summary.editorHints.map(withUnpricedImpact),
      estimatedImpactPoints: Math.min(100 - (score ?? report.overallScore), priorityActions.reduce((sum, action) => sum + action.expectedImpact.maxPoints, 0)),
    },
    intelligence,
    methodology: {
      ...report.methodology,
      version: intelligence.methodology.version,
      confidence: confidenceBand(intelligence.overallScore.confidence),
      explanation: "Resume Quality uses the fixed early-career technical profile. Parser uncertainty is reported as confidence and an interval; category weights are never renormalized at runtime.",
      limitations: intelligence.methodology.limitations,
    },
  };
}
