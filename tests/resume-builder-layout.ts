import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { resolveResumeBuilderJourneyRecommendation, type ResumeBuilderJourneyContext } from "../src/lib/resume-builder-contract";
import { resumeCheckerBuilderHref } from "../src/lib/resume-checker-builder";
import type { IntelligenceRecommendation } from "../src/lib/resume-intelligence-types";
import { recommendResumeTemplateId } from "../src/lib/resume-templates";

const root = resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(resolve(root, file), "utf8");
const workspace = read("src/components/resume/builder-workspace.tsx");
const structuredEditor = [
  "structured-content-panel.tsx",
  "structured-content-editor-fields.tsx",
  "structured-content-repeatable-editors.tsx",
  "structured-content-credentials-editor.tsx",
].map((file) => read(`src/components/resume/${file}`)).join("\n");
const templateGallery = read("src/components/resume/resume-template-gallery.tsx");
const editor = read("src/components/resume/document-editor.tsx");
const styles = read("src/app/globals.css");
const page = read("src/app/dashboard/builder/page.tsx");
const checker = read("src/components/resume/checker-flow.tsx");
const improvementStudio = read("src/components/resume/resume-improvement-studio.tsx");
const linkedinCoach = read("src/components/linkedin/linkedin-coach-report.tsx");
const linkedinFlow = read("src/components/linkedin/linkedin-flow.tsx");
const linkedinPage = read("src/app/dashboard/linkedin/page.tsx");
const linkedinChecklist = read("src/lib/linkedin-coach-checklist.ts");
const builderContract = read("src/lib/resume-builder-contract.ts");
const playwrightFixture = read("src/lib/resume-builder-playwright-fixture.ts");

for (const landmark of [
  "Resume Builder command bar",
  "Resume outline",
  "Resume canvas",
  "Resume inspector",
  "Builder status",
]) {
  assert.match(workspace, new RegExp(landmark), `Builder layout is missing ${landmark}`);
}

for (const testId of [
  "standalone-resume-builder",
  "builder-resume-canvas",
  "builder-contextual-inspector",
  "builder-document-inspector",
]) {
  assert.match(workspace, new RegExp(testId), `Builder layout is missing ${testId}`);
}

assert.match(workspace, /useState<"preview" \| "edit">\(initialInspector === "design" \? "preview" : "edit"\)/, "the Resume must open in edit mode by default and in live preview for a Design deep link");
assert.match(workspace, /commandRequest=\{editorCommand\}/, "the command bar must control the existing editor history");
assert.match(workspace, /onHistoryStateChange=\{setEditorHistory\}/, "undo and redo capability must come from Tiptap");
assert.match(editor, /export type DocumentEditorCommand = \{ id: number; type: "undo" \| "redo" \| "improve" \}/);
assert.match(editor, /nextEditor\.can\(\)\.undo\(\)/);
assert.match(editor, /nextEditor\.can\(\)\.redo\(\)/);
assert.match(editor, /void improveCurrentLine\(\)/, "the contextual AI inspector must invoke the existing reviewable line-improvement flow");
assert.match(workspace, /Alt plus arrow keys reorder/, "outline reordering needs a keyboard alternative");
assert.match(workspace, /setFocusRequest\(\(current\) => \(\{ id: \(current\?\.id \?\? 0\) \+ 1, text: section\.heading \}\)\)/, "outline selection must focus the matching document section");
assert.match(workspace, /Search resume \(Ctrl\+F\)/, "Builder search needs a discoverable keyboard shortcut");
assert.match(workspace, /data-testid="builder-ai-workspace"/, "Builder needs a contextual AI workspace");
assert.match(workspace, /data-testid="builder-review-command"/, "the command bar must expose the review queue");
assert.match(workspace, /presentation="inspector"/, "recommendation review must stay inside the contextual Builder inspector");
assert.match(workspace, /data-review-active=\{activePanel === "review" && Boolean\(selectedRecommendation\)\}/, "the document canvas and review inspector must share one workspace");
assert.match(workspace, /data-design-active=\{activePanel === "design"\}/, "template browsing needs a deliberate desktop inspector width");
assert.doesNotMatch(workspace, /mt-6 scroll-mt-24[\s\S]*<ResumeImprovementStudio/, "the improvement Studio must not render below the full-height Builder");
assert.match(workspace, /draftDiffersFromBase/, "publication must distinguish a saved draft from an unchanged Base Resume");
assert.match(workspace, /data-testid="builder-version-lineage"/, "the Builder needs visible Base-version and draft lineage");
assert.match(workspace, /<ResumeTemplateGallery/, "the Design inspector needs the shared large-preview template gallery");
assert.match(workspace, /data-content-active=\{activePanel === "content"\}/, "structured editing needs a deliberate inspector width");
assert.match(workspace, /onSectionChange=\{selectStructuredContentSection\}/, "structured section navigation must update the Builder selection");
assert.match(workspace, /structuredContentSectionForHeading\(selectedSection\.heading\) === contentSection/, "section actions must target only the visible structured section");
assert.match(workspace, /validateBuilderDocument\(latest\.document\)/, "autosave must defer incomplete canonical entries instead of sending an invalid draft");
assert.match(workspace, /"INVALID_DRAFT"/, "manual save and export flows need a deterministic incomplete-entry failure");
assert.match(structuredEditor, /role="tablist"/, "structured sections need a single keyboard-navigable tab stop");
assert.match(structuredEditor, /role="tab"/, "structured section controls need tab semantics");
assert.match(structuredEditor, /role="tabpanel"/, "the visible structured section needs a labelled panel");
assert.match(structuredEditor, /aria-selected=\{selected\}/, "structured section selection cannot rely on color alone");
assert.match(structuredEditor, /tabIndex=\{selected \? 0 : -1\}/, "structured section tabs need roving keyboard focus");
assert.match(structuredEditor, /event\.key === "ArrowLeft"/, "structured section tabs need arrow-key navigation");
assert.match(structuredEditor, /event\.key === "ArrowRight"/, "structured section tabs need arrow-key navigation");
assert.match(structuredEditor, /aria-expanded=\{expanded\}/, "entry disclosures must expose their state");
assert.match(structuredEditor, /aria-controls=\{bodyId\}/, "entry disclosures must identify their controlled fields");
assert.match(structuredEditor, /<FormField/, "structured inputs must reuse the programmatically associated form primitive");
assert.match(structuredEditor, /<EmptyState/, "repeatable sections need actionable empty states");
assert.match(structuredEditor, /Move \$\{title\} up/, "entry reordering needs accessible action names");
assert.match(structuredEditor, /Move \$\{title\} down/, "entry reordering needs accessible action names");
assert.match(structuredEditor, /Duplicate \$\{title\}/, "entry duplication needs an accessible action name");
assert.match(structuredEditor, /privacy="resume-editor"/, "entry deletion must remain private in the shared portal");
assert.match(structuredEditor, /role="status" aria-live="polite"/, "sync, validation, and undo feedback must be announced");
assert.doesNotMatch(structuredEditor, /(?:bg|text|border)-\[#/, "the structured editor must preserve TalentLaunch semantic theme tokens");
assert.match(templateGallery, /data-testid="resume-template-picker"/, "the Design inspector needs a focused template picker");
assert.match(templateGallery, /data-testid="template-gallery"/, "the template gallery needs a stable test boundary");
assert.match(templateGallery, /role="radiogroup"/, "template choices must expose single-selection semantics");
assert.match(templateGallery, /aria-orientation="horizontal"/, "the template radio group must expose its visual orientation");
assert.match(templateGallery, /role="radio"/, "each template must expose its selected state to assistive technology");
assert.match(templateGallery, /aria-checked=\{selected\}/, "template selection cannot rely on color alone");
assert.match(templateGallery, /event\.key === "ArrowLeft"/, "the gallery must support keyboard comparison");
assert.match(templateGallery, /event\.key === "ArrowRight"/, "the gallery must support keyboard comparison");
assert.match(templateGallery, /event\.key === "ArrowUp"/, "the custom radio group must support the complete arrow-key pattern");
assert.match(templateGallery, /event\.key === "ArrowDown"/, "the custom radio group must support the complete arrow-key pattern");
assert.match(templateGallery, /track\.scrollTo/, "the selected template must remain visible without moving the vertical inspector");
assert.match(templateGallery, /prefers-reduced-motion: reduce/, "carousel movement must respect reduced-motion preferences");
assert.match(templateGallery, /buildResumeTemplateModel\(document\)/, "template previews must use the user’s canonical Resume rather than sample content");
assert.match(workspace, /Content unchanged\. Page fit is measured/, "template application must explain that Resume content is preserved");
assert.match(workspace, /function applyTemplate[\s\S]*setMobileSurface\("document"\)[\s\S]*changeCanvasView\("preview"\)/, "template selection must reveal the live preview on narrow workspaces");
assert.match(workspace, /templateFilter === "strict" && template\.atsProfile === "strict"/, "Strict ATS filtering must not include Standard templates");
assert.match(improvementStudio, /presentation\?: "page" \| "inspector"/, "the shared review Studio needs an inspector presentation");
for (const trustField of ["What to change", "Why it matters", "Evidence", "Expected improvement", "Confidence"]) {
  assert.match(workspace, new RegExp(trustField), `AI recommendations must explain ${trustField}`);
}
assert.match(workspace, /Preview on selected line/, "AI actions must begin with a reviewable preview instead of silently changing the Resume");
assert.match(workspace, /qualityMarkers=\{documentQualityMarkers\}/, "the canvas must receive quality signals from the shared Resume Intelligence result");
assert.match(workspace, /onQualityMarkerActivate=\{\(recommendationId\)/, "inline diagnostics must hand off to the existing recommendation review workflow");
assert.match(editor, /data-testid="resume-inline-ai-toolbar"/, "selected text needs an anchored document-local toolbar");
assert.match(editor, /Nothing changes until accepted/, "inline AI must communicate the explicit approval boundary");
assert.match(editor, /improvementRequest\.current\?\.controller\.abort\(\)/, "obsolete inline AI requests must be cancelled");
assert.match(editor, /buildResumeWordDiff/, "inline review must reuse the shared word-level diff");
assert.match(editor, /data-testid="editor-line-diff"/, "inline review must visually identify changed words");
assert.match(editor, /event\.altKey && event\.key === "Enter"/, "the selected line needs a keyboard-first AI action");
assert.match(editor, /event\.key === "Escape" && \(pendingLine \|\| busy\)/, "AI generation and review must be cancellable from the keyboard");
assert.match(editor, /nextResumeQualityBlockId/, "quality signals need deterministic previous and next navigation");
assert.match(editor, /Filter quality signals by category/, "the heatmap needs category filtering");

for (const selector of [
  ".builder-shell",
  ".builder-command-bar",
  ".builder-workspace-grid",
  ".builder-outline-region",
  ".builder-canvas-region",
  ".builder-inspector-region",
  ".builder-status-bar",
  ".resume-inline-ai-menu",
  ".resume-quality-navigator",
]) {
  assert.match(styles, new RegExp(selector.replace(".", "\\.")), `missing Builder style ${selector}`);
}

assert.match(styles, /@container builder-shell \(max-width: 1019px\)/, "tablet drawers must be container-responsive");
assert.match(styles, /@container builder-shell \(max-width: 699px\)/, "mobile tabs must be container-responsive");
assert.match(styles, /grid-template-columns: minmax\(188px, 204px\) minmax\(540px, 1fr\) minmax\(276px, 304px\)/, "desktop layout must keep the Resume canvas dominant while preserving both rails");
assert.match(styles, /builder-workspace-grid\[data-review-active="true"\]/, "the review inspector needs a deliberate desktop width and responsive fallback");
assert.match(styles, /builder-workspace-grid\[data-design-active="true"\][\s\S]*minmax\(420px, 1fr\) minmax\(400px, 460px\)/, "the Design layout must fit above the drawer breakpoint while preserving meaningful previews");
assert.match(styles, /builder-workspace-grid\[data-content-active="true"\][\s\S]*minmax\(460px, 1fr\) minmax\(360px, 400px\)/, "the structured editor needs enough width for readable repeatable forms");
assert.match(styles, /\.structured-section-tabs[\s\S]*overflow-x: auto/, "structured section navigation must remain reachable in a narrow inspector");
assert.match(styles, /\.structured-entry-actions button[\s\S]*width: 30px[\s\S]*height: 30px/, "desktop entry actions should stay compact");
assert.match(styles, /@media \(pointer: coarse\)[\s\S]*\.structured-entry-actions button[\s\S]*width: 44px[\s\S]*height: 44px/, "entry actions need coarse-pointer touch targets");
assert.match(styles, /\.resume-template-gallery-track[\s\S]*scroll-snap-type: inline mandatory/, "template browsing needs a contained horizontal snap carousel");
assert.match(styles, /\.resume-template-card\[data-selected="true"\]/, "the selected template needs a persistent visual state");
assert.match(styles, /\.template-filter-control button[\s\S]*min-height: 44px/, "template filters need coarse-pointer touch targets");
assert.match(styles, /\.resume-format-actions[\s\S]*overflow-x: auto/, "mobile formatting controls must remain reachable without making the document toolbar taller");
assert.match(styles, /\.builder-panel-heading \.builder-panel-close,[\s\S]*display: none/, "drawer controls must stay hidden in the desktop workspace");
assert.match(workspace, /builder-export-bar/, "Builder exports must use the shared workspace visual rhythm");
assert.match(styles, /prefers-reduced-motion: reduce/, "the application must preserve reduced-motion behavior");
assert.match(styles, /data-editor-active="true"/, "the selected Resume block needs a visible active state");
assert.match(page, /<h1 className="sr-only">Resume Builder<\/h1>/, "the route needs one accessible page heading");
assert.doesNotMatch(page, /Visual editing, AI suggestions/, "the working surface should not repeat a marketing-style page header");
assert.match(page, /getCheckerReport\(userId, reportId\)/, "Resume Check handoff must verify report ownership on the server");
assert.match(page, /journeyContext=\{journeyContext\}/, "the Builder route must pass validated report context into the workspace");
assert.match(page, /await import\(\s*"@\/lib\/resume-builder-playwright-fixture"\s*\)/, "the synthetic Playwright fixture must stay behind a lazy server-only import");
assert.doesNotMatch(page, /^import .*resume-builder-playwright-fixture/m, "the synthetic Playwright fixture must not be statically bundled into the Builder route");
assert.match(playwrightFixture, /Avery Morgan/, "the deterministic fixture must use its synthetic identity");
assert.match(playwrightFixture, /avery\.morgan@example\.com/, "the deterministic fixture must use a reserved example.com address");
assert.doesNotMatch(playwrightFixture, /@gmail\.com|\+91[\d\s-]{8,}/i, "the deterministic fixture must not contain real-user-style contact data");
assert.match(page, /singleParam\(params\.source\) === "linkedin"/, "LinkedIn may open only the validated Builder arrival state");
assert.match(page, /BUILDER_PANELS\.find/, "Builder deep links must validate the requested inspector panel");
assert.match(linkedinCoach, /dashboard\/builder\?panel=review&source=linkedin/, "LinkedIn Coach must hand Resume evidence work to the one Builder");
for (const presentationKind of [
  "profile-value",
  "context-tags",
  "copy-comparison",
  "media-diagnostic",
  "rewrite-pairs",
  "writing-issues",
  "resume-comparison",
  "experience-entries",
  "skills-evidence",
  "recommendation-templates",
  "age-proxy-checks",
]) {
  assert.match(linkedinCoach, new RegExp(`"${presentationKind}"`), `LinkedIn Coach must register the ${presentationKind} specialized view`);
}
assert.match(linkedinCoach, /satisfies Record|Record<[\s\S]*PresentationKind/, "LinkedIn Coach specialized views must use a typed renderer registry");
assert.match(linkedinCoach, /No image file was available, so TalentLaunch did not guess/, "missing media must stay explicitly unverified");
assert.doesNotMatch(linkedinCoach, /bg-\[#|text-\[#|border-\[#/, "LinkedIn Coach specialized views must preserve TalentLaunch semantic theme tokens");
assert.match(linkedinFlow, /linkedinAnalysisId=\$\{encodeURIComponent\(result\.analysisId\)\}&linkedinStep=resume-match/, "LinkedIn Coach must identify the exact owned analysis and Resume comparison step");
assert.match(page, /linkedinAnalysisId\?: string \| string\[\]/, "the Builder route must declare the exact LinkedIn analysis parameter");
assert.match(page, /linkedinStep\?: string \| string\[\]/, "the Builder route must declare the bounded LinkedIn coach step parameter");
assert.match(page, /isResumeUuid\(requestedLinkedInAnalysisId\)/, "the Builder route must reject malformed LinkedIn analysis IDs");
assert.match(page, /singleParam\(params\.linkedinStep\) === "resume-match"/, "the Builder route must accept only the Resume comparison handoff step");
assert.match(page, /getLinkedInAnalysisById\(userId, linkedinAnalysisId\)/, "the Builder route must load the exact ownership-scoped LinkedIn analysis");
assert.match(page, /item\.id === linkedinStep/, "the Builder route must resolve the requested coach step from the saved analysis");
assert.match(page, /issues: classifiedAnalysis\.intelligence\.comparison\.slice\(0, 30\)/, "the Builder handoff must use a bounded set of freshness-classified Resume comparison issues");
assert.match(page, /linkedinReviewContext=\{linkedinReviewContext\}/, "the Builder route must pass the exact LinkedIn evidence context into the workspace");
assert.match(builderContract, /export type LinkedInResumeReviewContext[\s\S]*analysisId: string[\s\S]*stepId: "resume-match"[\s\S]*issues: LinkedInComparisonIssue\[\]/, "the Builder needs a typed LinkedIn Resume evidence handoff");
assert.match(workspace, /data-testid="builder-linkedin-review-context"/, "the Review inspector must expose the LinkedIn handoff as a stable visible context");
assert.match(workspace, /data-analysis-id=\{context\.analysisId\}/, "the rendered handoff must stay tied to the exact saved LinkedIn analysis");
assert.match(workspace, /LinkedIn and Resume differences/, "the handoff must label its evidence comparison");
assert.match(workspace, /<span className="font-medium text-foreground">Resume:<\/span> \{issue\.resumeValue\}/, "the handoff must render the Resume-side evidence");
assert.match(workspace, /<span className="font-medium text-foreground">LinkedIn:<\/span> \{issue\.linkedinValue \?\? "Not found in supplied evidence"\}/, "the handoff must render the LinkedIn-side evidence");
assert.match(workspace, /This handoff never changes the Resume automatically/, "the LinkedIn handoff must preserve explicit user control");
assert.match(workspace, /Saved \{context\.generatedAt\.slice\(0, 10\)\}/, "the handoff must identify when its saved analysis was generated");
assert.match(workspace, /context\.targetRole \? ` for \$\{context\.targetRole\}` : ""/, "the handoff must retain its target-role context");
assert.match(workspace, /\/dashboard\/linkedin\?analysisId=\$\{encodeURIComponent\(context\.analysisId\)\}/, "Open analysis must return to the exact saved LinkedIn scan");
assert.match(workspace, /linkedinReviewContext=\{linkedinReviewContext\}/, "the exact LinkedIn context must reach the Builder Review panel");
assert.match(linkedinPage, /isResumeUuid\(params\.analysisId\.trim\(\)\)/, "the LinkedIn page must reject malformed saved-analysis IDs");
assert.match(linkedinPage, /getLinkedInAnalysisById\(user\.id, requestedAnalysisId\)/, "the LinkedIn page must owner-load the exact requested analysis");
assert.match(
  linkedinPage,
  /const initialResult = requestedAnalysis[\s\S]*initialHistory\.find\(\(analysis\) => analysis\.analysisId === requestedAnalysis\.analysisId\) \?\? null[\s\S]*: initialHistory\[0\] \?\? null/,
  "the exact requested analysis must win over the latest history item after freshness decoration",
);
assert.match(page, /loadCurrentLinkedInEvidenceSnapshot\(userId, \{ strict: true \}\)/, "the Builder must verify current evidence before opening a LinkedIn handoff");
assert.match(page, /getLatestLinkedInCoachAnalysisId\(userId\)/, "the Builder must reject a superseded LinkedIn handoff");
assert.match(page, /withLinkedInEvidenceFreshness\(analysis, currentSnapshot, latestAnalysisId\)/, "the Builder handoff must use the canonical freshness classifier");
assert.match(builderContract, /evidenceFreshness: LinkedInEvidenceFreshness/, "the LinkedIn Builder handoff must carry its server-classified freshness state");
assert.match(workspace, /!context\.evidenceFreshness\.actionable/, "the Builder must branch before rendering stale LinkedIn discrepancies");
assert.match(workspace, /Fresh LinkedIn analysis required/);
assert.match(workspace, /data-read-only="true"/);
assert.match(linkedinChecklist, /new URL\("\/dashboard\/builder", input\.appOrigin\)/, "the emailed checklist must build its Resume destination from the trusted app origin");
assert.match(linkedinChecklist, /resumeDestination\.searchParams\.set\("panel", "review"\)/, "the emailed checklist must open the Builder Review queue");
assert.match(linkedinChecklist, /resumeDestination\.searchParams\.set\("source", "linkedin"\)/, "the emailed checklist must retain its LinkedIn arrival source");
assert.match(linkedinChecklist, /resumeDestination\.searchParams\.set\("linkedinAnalysisId", analysisId\)/, "the emailed checklist must carry the exact saved analysis");
assert.match(linkedinChecklist, /resumeDestination\.searchParams\.set\("linkedinStep", "resume-match"\)/, "the emailed checklist must identify the Resume comparison step");
assert.match(checker, /detail: \{ checkId: check\.id \}/, "the report CTA must carry the exact check into the diagnostic workspace");
assert.match(checker, /if \(checkId !== check\.id\) return;/, "only the matching diagnostic may respond to the report CTA");
assert.match(checker, /queuedAnalysis = draftSaveQueue\.current\.then\(runAnalysis, runAnalysis\)/, "reanalysis must serialize with draft metadata saves");
assert.match(checker, /activeReportRecommendation = selectedRecommendation[\s\S]*recommendationId === selectedRecommendation\.recommendationId/, "the Checker handoff must use only a recommendation persisted in the saved report");
assert.match(checker, /standaloneBuilderHref=\{standaloneBuilderHref\}/, "the exact saved-report recommendation must be offered to the standalone Builder");
assert.match(improvementStudio, /data-testid="checker-open-builder-recommendation"/, "the recommendation review must expose the standalone Builder handoff");
assert.match(workspace, /data-testid="builder-journey"/, "the Builder needs a visible Resume Check arrival state");
assert.match(workspace, /Nothing changes until you review and accept the suggestion/, "the handoff must preserve explicit user approval");

const sourceRecommendation: IntelligenceRecommendation = {
  recommendationId: "report-recommendation",
  version: "1.0.0",
  priority: 90,
  severity: "high",
  title: "Strengthen outcome evidence",
  action: "Make the result explicit.",
  categoryId: "impact_evidence",
  factorIds: ["impact.outcomes"],
  evidenceTarget: {
    canonicalPath: "/experience/0/bullets/0",
    itemId: "bullet-1",
    sourceLineIds: ["line-1"],
    quote: "Built a dashboard for students.",
  },
  expectedMechanicalDelta: { min: 2, max: 5 },
  expectedUserValue: "Recruiters can verify the outcome.",
  confidence: 0.85,
  effort: "under_5_min",
  difficulty: "simple_edit",
  truthConstraints: ["Do not invent facts."],
  resolutionTest: "The bullet contains an outcome.",
};
const journeyContext: ResumeBuilderJourneyContext = {
  baseVersionId: "00000000-0000-4000-8000-000000000002",
  scoreBefore: 78,
  targetRole: "Frontend Engineer",
  recommendation: sourceRecommendation,
};
const refreshedRecommendation = {
  ...sourceRecommendation,
  recommendationId: "refreshed-recommendation",
};
assert.equal(
  resolveResumeBuilderJourneyRecommendation(journeyContext, [sourceRecommendation]),
  sourceRecommendation,
  "the exact report recommendation should survive the handoff",
);
assert.equal(
  resolveResumeBuilderJourneyRecommendation(journeyContext, [refreshedRecommendation]),
  refreshedRecommendation,
  "a regenerated recommendation may match the same canonical evidence item",
);
assert.equal(
  resolveResumeBuilderJourneyRecommendation(journeyContext, [{
    ...refreshedRecommendation,
    evidenceTarget: { ...refreshedRecommendation.evidenceTarget!, itemId: "different-bullet", quote: "A different line." },
  }]),
  null,
  "the Builder must not focus a different line when report context is stale",
);
assert.equal(
  resumeCheckerBuilderHref(
    "00000000-0000-4000-8000-000000000001",
    "recommendation:impact+evidence",
  ),
  "/dashboard/builder?panel=review&reportId=00000000-0000-4000-8000-000000000001&recommendationId=recommendation%3Aimpact%2Bevidence",
  "the Checker must safely encode the exact saved report and recommendation context",
);
assert.equal(resumeCheckerBuilderHref(null, "recommendation-1"), null);
assert.equal(resumeCheckerBuilderHref("00000000-0000-4000-8000-000000000001", null), null);

assert.equal(recommendResumeTemplateId({ targetRole: "Frontend Engineer", pageCount: 1, wordCount: 620 }), "engineering");
assert.equal(recommendResumeTemplateId({ targetRole: "Research Scientist", pageCount: 2, wordCount: 700 }), "academic");
assert.equal(recommendResumeTemplateId({ targetRole: "Product Manager", pageCount: 1, wordCount: 640 }), "product-focused");
assert.equal(recommendResumeTemplateId({ targetRole: "Frontend Engineer", pageCount: 3, wordCount: 1_000 }), "compact-impact", "page overflow should prioritize the compact safe preset");
assert.equal(recommendResumeTemplateId({ targetRole: "", pageCount: 1, wordCount: 500 }), "ats-clean");

// The evidence graph was computed for months and rendered nowhere. These guard
// the wiring, which is the part that silently regresses: the ledger reads the
// graph straight off the synced profile, so a refactor that drops the prop
// leaves the page rendering fine and the differentiator invisible again.
const careerPage = read("src/app/dashboard/career/page.tsx");
assert.match(careerPage, /import \{ EvidenceLedger \}/, "the career page must render the evidence ledger");
assert.match(
  careerPage,
  /<EvidenceLedger graph=\{profileSync\.profile\.evidenceGraph\}/,
  "the ledger must read the graph off the synced profile rather than recompute it",
);

const ledger = read("src/components/career/evidence-ledger.tsx");
assert.match(
  ledger,
  /summary\.verifiedClaims \+ summary\.supportedClaims/,
  "provable counts verified and supported only — a claim with no inspectable source is not provable",
);
assert.doesNotMatch(
  ledger,
  /needsEvidenceClaims\s*\+|\+\s*summary\.needsEvidenceClaims/,
  "needs_evidence must never be folded into the provable count",
);

// The elicitation module sat tested and unwired for weeks, which is the same
// way the evidence graph stayed invisible. These assert the whole path: the
// route computes the questions server-side (the client snapshot carries bullet
// counts, not bullet text), the report carries them, and the panel renders.
const checkRoute = read("src/app/api/resume/check/route.ts");
assert.match(checkRoute, /findElicitationTargets\(resumeDocument, \{ limit: 3 \}\)/, "the route must compute evidence questions from the parsed document");

const reportView = read("src/components/resume/enhancv-report.tsx");
assert.match(reportView, /<EvidenceQuestions questions=\{report\.evidenceQuestions\}/, "the report must render the questions it was given");

const questions = read("src/components/resume/evidence-questions.tsx");
assert.match(questions, /I don&apos;t know this one/, "there must always be an exit that is not a guess");
assert.doesNotMatch(
  questions,
  /suggestedContent|improved|rewrite\s*=/,
  "the panel captures answers only — turning one into resume text goes through the improve endpoint, where it is checked against what the candidate said",
);
// This panel is a client component. A value import from evidence-elicitation
// reaches resume-intelligence and node:crypto, and the production build fails
// with UnhandledSchemeError. The unit suite cannot catch it, because it never
// runs next build — so it is caught here instead. Type imports are erased and
// remain fine.
assert.doesNotMatch(
  questions,
  /^import \{[^}]*\} from "@\/lib\/(evidence-elicitation|resume-intelligence)"/m,
  "a client component must not value-import server-only modules — build it server-side and pass plain data",
);
assert.match(questions, /^"use client";/m, "the guard above only matters while this is a client component");

console.log("Resume Builder layout tests passed");
