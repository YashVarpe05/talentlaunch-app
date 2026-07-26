import type { UnifiedCareerProfile } from "./profile-sync";
import type { CheckResult } from "./resume-checker";

export function buildProfileSyncReportChecks(profile: UnifiedCareerProfile | null): CheckResult[] {
  if (!profile) return [];
  const pending = profile.suggestions.filter((suggestion) => suggestion.status === "pending").length;
  const conflicts = profile.conflicts.length;
  const score = profile.completeness.score;
  const evidence = profile.evidenceGraph;
  const evidenceStatus = evidence.summary.needsEvidenceClaims > 0 ? "warning" : evidence.summary.verifiedClaims > 0 ? "pass" : "info";
  const checks: CheckResult[] = [{
    id: "unified_profile_consistency",
    category: "content",
    title: "Unified Career Profile",
    status: conflicts > 0 ? "warning" : score >= 75 ? "pass" : "info",
    engine: "rule",
    findingCount: conflicts,
    summary: `${score}% complete with ${conflicts} conflict${conflicts === 1 ? "" : "s"} and ${pending} pending review${pending === 1 ? "" : "s"}.`,
    detail: "This compares the Base Resume with user-owned GitHub, LinkedIn, project, and application evidence. It never edits a source automatically.",
    evidence: [
      { text: `${profile.verification.verifiedSkills} verified skills`, note: "cross-platform evidence" },
      { text: `${profile.verification.verifiedProjects} verified projects`, note: "project evidence" },
      ...(profile.conflicts[0] ? [{ text: profile.conflicts[0].summary, note: "highest-priority conflict" }] : []),
    ],
    fix: pending ? "Open Career Intelligence and approve or reject each evidence-backed sync suggestion." : undefined,
    faqs: [
      { q: "Will this overwrite my Resume?", a: "No. Approval records your decision; Resume changes still happen in the Builder and create a new version." },
      { q: "What counts as verified?", a: "Unified fields are cross-checked with another source. The Evidence Engine separately requires at least two independent supporting sources for a verified claim." },
    ],
    weight: 1,
    confidence: profile.sourceFreshness.github || profile.sourceFreshness.linkedin ? "high" : "medium",
  }, {
    id: "career_evidence_coverage",
    category: "content",
    title: "Career Evidence Coverage",
    status: evidenceStatus,
    engine: "rule",
    findingCount: evidence.summary.needsEvidenceClaims,
    summary: `${evidence.summary.verifiedClaims} verified, ${evidence.summary.supportedClaims} supported, and ${evidence.summary.needsEvidenceClaims} unsupported career claims.`,
    detail: "Resume claims are checked against visible GitHub repositories, Talent Launch projects, user-imported LinkedIn data, saved applications, and analyzed portfolio evidence when available.",
    evidence: [
      { text: `${evidence.summary.averageConfidence}% average evidence confidence`, note: "all Resume claims" },
      ...evidence.claims.filter((claim) => claim.status === "needs_evidence").slice(0, 3).map((claim) => ({ text: claim.claim, note: claim.nextAction ?? "needs evidence" })),
    ],
    fix: evidence.summary.needsEvidenceClaims ? "Open Career Intelligence and add inspectable evidence for the highest-priority unsupported claims." : undefined,
    faqs: [
      { q: "Does listing a skill twice verify it?", a: "No. Confidence grows from independent evidence sources, not repeated wording in one source." },
      { q: "Is a portfolio link automatically proof?", a: "No. A link is marked connected but unavailable until its content is analyzed safely." },
    ],
    weight: 1,
    confidence: evidence.summary.totalClaims > 0 ? "high" : "low",
  }];
  if (profile.portfolio.analyzed) checks.push({
    id: "portfolio_health",
    category: "content",
    title: "Portfolio Health",
    status: (profile.portfolio.overallScore ?? 0) >= 75 ? "pass" : (profile.portfolio.overallScore ?? 0) >= 50 ? "warning" : "fail",
    engine: "rule",
    summary: `Analyzed portfolio health is ${profile.portfolio.overallScore ?? 0}/100 with ${profile.portfolio.verifiedProjects} cross-verified project${profile.portfolio.verifiedProjects === 1 ? "" : "s"}.`,
    detail: "The public portfolio is checked for project evidence, recruiter experience, performance, accessibility, and SEO. These signals support career claims but do not replace the Resume.",
    evidence: [
      { text: `${profile.portfolio.performance ?? 0}/100 performance`, note: "PageSpeed or bounded fallback" },
      { text: `${profile.portfolio.accessibility ?? 0}/100 accessibility`, note: "rendered or semantic checks" },
      { text: `${profile.portfolio.seo ?? 0}/100 SEO`, note: "metadata and discoverability" },
    ],
    fix: (profile.portfolio.overallScore ?? 0) < 75 ? "Open Portfolio Intelligence and review the highest-impact evidence-backed recommendation." : undefined,
    faqs: [
      { q: "Will Talent Launch edit my portfolio?", a: "No. Recommendations require review and are never applied to the website automatically." },
      { q: "Does a portfolio link count as evidence?", a: "Only analyzed public content counts as evidence; a URL by itself remains unverified." },
    ],
    weight: 1,
    confidence: "high",
  });
  return checks;
}
