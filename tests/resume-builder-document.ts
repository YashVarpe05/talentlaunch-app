import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  builderDocumentToMarkdown,
  reconcileBuilderDocument,
  synchronizeBuilderSections,
  validateBuilderDocument,
} from "../src/lib/resume-builder-document";
import { buildResumeTemplateModel } from "../src/lib/resume-template-model";
import { buildCanonicalResumeDocument } from "../src/lib/resume-foundation";
import {
  duplicateExperienceEntry,
  insertResumeEntryCopy,
  moveResumeEntry,
  restoreRemovedResumeEntry,
} from "../src/lib/resume-structured-editor";

const source = `Yash Varpe
yash@example.com | +91 9876543210 | linkedin.com/in/yash | github.com/yash

SUMMARY
Software engineer building reliable products.

SKILLS
TypeScript, React, PostgreSQL

EXPERIENCE
Software Engineer | Example Labs | 2024 - Present
- Built a React dashboard used by 200 customers.

PROJECTS
TalentLaunch
- Built a TypeScript Resume Intelligence workflow.

EDUCATION
B.Tech Computer Science | Example University | 2021 - 2025`;

const original = buildCanonicalResumeDocument(source, { source: "builder" }).document;
assert.ok(original.experience?.[0]?.bullets[0], "fixture must contain one experience bullet");

const sourceEntry = structuredClone(original.experience![0]);
sourceEntry.sourceRefs = ["source:experience"];
sourceEntry.bullets[0].sourceRefs = ["source:bullet"];
sourceEntry.bullets[0].evidenceRefs = ["evidence:bullet"];
sourceEntry.links = [{
  id: crypto.randomUUID(),
  type: "website",
  url: "https://example.com/work",
  label: "Work sample",
  verificationStatus: "extracted",
  sourceRefs: ["source:link"],
}];
const copiedEntry = duplicateExperienceEntry(sourceEntry);
assert.notEqual(copiedEntry.id, sourceEntry.id, "duplicated entries need a new canonical identity");
assert.notEqual(copiedEntry.bullets[0].id, sourceEntry.bullets[0].id, "duplicated bullets need new identities");
assert.notEqual(copiedEntry.links[0].id, sourceEntry.links[0].id, "duplicated links need new identities");
assert.deepEqual(copiedEntry.sourceRefs, [], "a user-created copy must not retain extracted entry provenance");
assert.deepEqual(copiedEntry.bullets[0].evidenceRefs, [], "a user-created copy must not duplicate evidence credit");
assert.deepEqual(copiedEntry.links[0].sourceRefs, [], "a user-created copy must not retain extracted link provenance");
assert.equal(sourceEntry.sourceRefs.length, 1, "duplicating must not mutate the original entry");

const insertedEntries = insertResumeEntryCopy([sourceEntry], 0, copiedEntry);
assert.deepEqual(insertedEntries.map((entry) => entry.id), [sourceEntry.id, copiedEntry.id], "copies should appear beside their source");
const movedEntries = moveResumeEntry(insertedEntries, 1, -1);
assert.deepEqual(movedEntries.map((entry) => entry.id), [copiedEntry.id, sourceEntry.id], "entry reordering must preserve canonical object identities");
assert.deepEqual(moveResumeEntry(movedEntries, 0, -1), movedEntries, "out-of-bounds moves must be a content-preserving no-op");
const editedRemaining = [{ ...copiedEntry, role: "Edited after removal" }];
const restoredEntries = restoreRemovedResumeEntry(editedRemaining, sourceEntry, 0);
assert.equal(restoredEntries[0].id, sourceEntry.id, "targeted undo should restore the removed entry at its prior position");
assert.equal(restoredEntries[1].role, "Edited after removal", "targeted undo must preserve edits made after removal");

const previous = structuredClone(original);
previous.experience![0].sourceRefs = ["source:experience"];
previous.experience![0].bullets[0].sourceRefs = ["source:bullet"];
previous.experience![0].bullets[0].evidenceRefs = ["evidence:bullet"];
const next = structuredClone(previous);
next.experience![0].bullets[0].text = "Built a React dashboard used by 500 customers.";
next.customSections = [{
  id: crypto.randomUUID(),
  title: "Leadership",
  position: 20,
  items: [{ id: crypto.randomUUID(), kind: "bullet", text: "Mentored four engineers.", position: 0 }],
  sourceRefs: [],
}];

const reconciled = reconcileBuilderDocument(previous, next);
assert.equal(reconciled.experience![0].id, previous.experience![0].id, "unchanged entry identity must survive edits");
assert.equal(reconciled.experience![0].bullets[0].id, previous.experience![0].bullets[0].id, "bullet identity must survive text edits");
assert.deepEqual(reconciled.experience![0].bullets[0].sourceRefs, [], "changed bullets must drop stale source references");
assert.deepEqual(reconciled.experience![0].bullets[0].evidenceRefs, [], "changed bullets must drop stale evidence references");
assert.deepEqual(reconciled.experience![0].sourceRefs, [], "changed entries must drop stale source references");
assert.equal(reconciled.sections.find((section) => section.type === "experience")?.items.some((item) => item.text.includes("500 customers")), true, "typed edits must update generic sections");
assert.equal(reconciled.sections.find((section) => section.type === "custom")?.heading, "Leadership", "custom sections must update generic sections");

const withoutCustomSection = structuredClone(reconciled);
withoutCustomSection.customSections = [];
assert.equal(synchronizeBuilderSections(withoutCustomSection).sections.some((section) => section.type === "custom"), false, "removed custom sections must not survive in generic sections");

const markdown = builderDocumentToMarkdown(reconciled);
assert.match(markdown, /## Leadership/);
assert.match(markdown, /Mentored four engineers/);
assert.equal(synchronizeBuilderSections(reconciled).sections.every((section, index) => section.position === index), true, "section positions must remain contiguous");

const multiEntryDocument = structuredClone(reconciled);
multiEntryDocument.basics.location = { display: "Pune, India" };
multiEntryDocument.projects = [
  ...multiEntryDocument.projects!,
  {
    ...structuredClone(multiEntryDocument.projects![0]),
    id: crypto.randomUUID(),
    name: "NOVA",
    technologies: ["NLP"],
    bullets: [{ id: crypto.randomUUID(), text: "Built an end-to-end NLP pipeline.", evidenceRefs: [], sourceRefs: [] }],
  },
];
const multiEntryMarkdown = builderDocumentToMarkdown(multiEntryDocument);
assert.match(multiEntryMarkdown, /yash@example\.com \| \+91 9876543210 \| Pune, India/);
assert.match(multiEntryMarkdown, /- Built a TypeScript Resume Intelligence workflow\.\n\n\*\*NOVA\*\*/);

const identityArtifact = structuredClone(reconciled);
identityArtifact.basics.linkedin = "linkedin.com/in/yash";
identityArtifact.basics.github = "github.com/yash";
identityArtifact.customSections = [...(identityArtifact.customSections ?? []), {
  id: crypto.randomUUID(),
  title: "Yash Varpe",
  position: 99,
  items: [{ id: crypto.randomUUID(), kind: "line", text: "yash@example.com | linkedin.com/in/yash | github.com/yash", position: 0 }],
  sourceRefs: [],
}];
const normalizedIdentity = synchronizeBuilderSections(identityArtifact);
assert.equal(normalizedIdentity.sections.some((section) => section.heading === "Yash Varpe"), false, "duplicate parsed identity sections must be removed");
assert.equal(validateBuilderDocument(normalizedIdentity).some((error) => /LinkedIn|GitHub/.test(error)), false, "scheme-less public profile URLs must validate");
normalizedIdentity.experience![0].organization = "Example Labs ()";
const templateModel = buildResumeTemplateModel(normalizedIdentity);
assert.equal(templateModel.name, "Yash Varpe");
assert.equal(templateModel.sections.some((section) => section.heading === "Yash Varpe"), false);
assert.equal(templateModel.sections.find((section) => section.type === "experience")?.entries[0]?.primary, "Software Engineer", "template model must preserve semantic entry fields");
assert.equal(templateModel.sections.find((section) => section.type === "experience")?.entries[0]?.secondary, "Example Labs", "template model must remove empty parser placeholders");
normalizedIdentity.basics.headline = "##";
assert.equal(buildResumeTemplateModel(normalizedIdentity).headline, null, "template model must suppress punctuation-only parser artifacts");

const partialProfile = structuredClone(normalizedIdentity);
partialProfile.basics.linkedin = "linkedin.com/in/";
partialProfile.basics.github = "github.com/";
const partialProfileResult = synchronizeBuilderSections(partialProfile);
assert.equal(partialProfileResult.basics.linkedin, "linkedin.com/in/", "partial LinkedIn input must remain editable");
assert.equal(partialProfileResult.basics.github, "github.com/", "partial GitHub input must remain editable");
partialProfile.basics.linkedin = null;
partialProfile.basics.github = null;
const clearedProfileResult = synchronizeBuilderSections(partialProfile);
assert.equal(clearedProfileResult.basics.linkedin, null, "cleared LinkedIn input must stay removed");
assert.equal(clearedProfileResult.basics.github, null, "cleared GitHub input must stay removed");
assert.equal(clearedProfileResult.basics.links?.some((link) => link.type === "linkedin" || link.type === "github"), false, "clearing profile URLs must remove derived profile links");

const invalid = structuredClone(reconciled);
invalid.basics.email = "not-an-email";
invalid.basics.linkedin = "javascript:alert(1)";
invalid.skills = [...(invalid.skills ?? []), structuredClone(invalid.skills![0])];
invalid.experience![0].dateRange = {
  start: { value: "2025-01", precision: "month" },
  end: { value: "2024-01", precision: "month" },
  isCurrent: false,
  display: null,
};
const errors = validateBuilderDocument(invalid);
assert.ok(errors.some((error) => /Email/.test(error)));
assert.ok(errors.some((error) => /LinkedIn/.test(error)));
assert.ok(errors.some((error) => /Duplicate skills/.test(error)));
assert.ok(errors.some((error) => /end date/.test(error)));

const root = process.cwd();
const migration = fs.readFileSync(path.join(root, "supabase/migrations/20260713010000_structured_resume_editor.sql"), "utf8");
assert.match(migration, /add column if not exists document_json jsonb/);
assert.match(migration, /add column if not exists revision bigint not null default 0/);
assert.match(migration, /resume_builder_draft_target_role_check/);
const lifecycleMigration = fs.readFileSync(path.join(root, "supabase/migrations/20260713120708_resume_variant_lifecycle.sql"), "utf8");
assert.match(lifecycleMigration, /add column if not exists active_variant_id uuid/);
assert.match(lifecycleMigration, /foreign key \(active_variant_id, user_id\)/, "active variants must remain ownership-scoped in the database");

const repository = fs.readFileSync(path.join(root, "src/lib/resume-builder-repository.ts"), "utf8");
assert.match(repository, /expectedRevision !== currentRevision/);
assert.match(repository, /eq\("revision", currentRevision\)/);
assert.match(repository, /getResumeBuilderDraftForPublish/);

const publishRoute = fs.readFileSync(path.join(root, "src/app/api/resume/check/create-version/route.ts"), "utf8");
assert.match(publishRoute, /getResumeBuilderDraftForPublish/);
assert.match(publishRoute, /savedDraft\?\.document/);

const builderApi = fs.readFileSync(path.join(root, "src/app/api/v1/resume-builder/route.ts"), "utf8");
assert.match(builderApi, /body\.mode === "verify_exports"/);
assert.match(builderApi, /verifyResumeExports/);
assert.match(builderApi, /body\.jobDescription/);
assert.match(builderApi, /jobDescription: jobDescription \|\| null/);
assert.match(builderApi, /jobMatch/);
const exportApi = fs.readFileSync(path.join(root, "src/app/api/resume/export/route.ts"), "utf8");
assert.match(exportApi, /resumeDocumentToDocx\(document/);

const workspace = fs.readFileSync(path.join(root, "src/components/resume/builder-workspace.tsx"), "utf8");
assert.match(workspace, /StructuredContentPanel/);
assert.match(workspace, /builderDraftId: draftIdRef\.current/);
assert.match(workspace, /key=\{selectedRecommendation\.recommendationId\}/, "changing recommendations must reset scoped evidence state");
assert.match(workspace, /RoleDiscoveryPanel/);
assert.match(workspace, /jdText=\{jobDescription\}/);
assert.match(workspace, /jobDescription=\{jobDescription\}/);
assert.match(workspace, /applicationId: activeJobTarget\?\.applicationId/);
assert.match(workspace, /activeVariantId: restored\.activeVariantId/, "variant restore must hydrate the server-authoritative active variant");
assert.match(workspace, /method: activeVariant \? "PATCH" : "POST"/);
assert.match(workspace, /jobTargetSource: activeJobTarget\?\.source/);
assert.match(workspace, /jobDescription: activeJobTarget\?\.jobDescription/);
assert.match(workspace, /"company", "role", "custom"/, "application and practice target variant types must remain selectable");
assert.doesNotMatch(workspace, /tailoringReport: analysis\?\.jobMatch/, "the browser must not author the stored tailoring report");
assert.doesNotMatch(workspace, /window\.(?:prompt|confirm)\(/);

const variantRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-variants/route.ts"), "utf8");
assert.match(variantRoute, /enforceFixedWindowLimit/);
assert.doesNotMatch(variantRoute, /tailoringReport: body\.tailoringReport/, "variant readiness must be computed on the server");
const variantItemRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-variants/[variantId]/route.ts"), "utf8");
assert.match(variantItemRoute, /updateResumeVariant/);
assert.match(variantItemRoute, /body\.expectedUpdatedAt/);
const variantExportRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-variants/[variantId]/export/route.ts"), "utf8");
assert.match(variantExportRoute, /requireFeature\("resume_export"/);
assert.match(variantExportRoute, /isResumeVariantExportCertified/);
assert.match(variantExportRoute, /variant\.freshness\.status !== "current"/, "stale variants must not retain downloadable certification");
assert.match(variantExportRoute, /sha256Hex/);
assert.match(variantExportRoute, /recordApplicationResumeExport/);
assert.match(variantExportRoute, /Cache-Control/);
const variantRestoreRoute = fs.readFileSync(path.join(root, "src/app/api/v1/resume-variants/[variantId]/restore/route.ts"), "utf8");
assert.match(variantRestoreRoute, /rebase: input\.rebase === true/);
assert.match(variantRestoreRoute, /resolutions/);

const variantRepository = fs.readFileSync(path.join(root, "src/lib/resume-builder-repository.ts"), "utf8");
assert.match(variantRepository, /verifyResumeExports/);
assert.match(variantRepository, /buildResumeVariantReadinessReport/);
assert.match(variantRepository, /match_score: input\.jobFitScore/);
assert.match(variantRepository, /eq\("updated_at", input\.expectedUpdatedAt\)/);
assert.match(variantRepository, /active_variant_id/);
assert.match(variantRepository, /applicationJobFingerprint/);
assert.match(variantRepository, /VARIANT_STALE/);
assert.match(variantRepository, /VARIANT_REBASE_CONFLICT/);

const applicationsWorkspace = fs.readFileSync(path.join(root, "src/components/applications/application-board.tsx"), "utf8");
assert.match(applicationsWorkspace, /ApplicationResumeHandoff/);
assert.match(applicationsWorkspace, /resume-variants\/\$\{app\.resume_variant_id\}\/export/);
assert.match(applicationsWorkspace, /JSON\.stringify\(\{ expectedRevision \}\)/, "application-linked restore must preserve draft concurrency");
assert.match(applicationsWorkspace, /dashboard\/builder\?variantId=/, "stale application variants must deep-link to Builder conflict review");
assert.match(applicationsWorkspace, /Mark as submitted/);
assert.match(applicationsWorkspace, /Confirm Resume submission/);
assert.doesNotMatch(applicationsWorkspace, /window\.confirm/);
assert.match(workspace, /ResumeRebaseConflict/, "Builder must present competing section changes before rebasing");

const improvementStudio = fs.readFileSync(path.join(root, "src/components/resume/resume-improvement-studio.tsx"), "utf8");
assert.match(improvementStudio, /id="resume-suggestion-edit"/, "generated suggestions must be editable before application");
assert.match(improvementStudio, /status === "rejected"/, "rejected suggestions must not remain directly applicable");
assert.match(improvementStudio, /updateConfirmedFact/, "changing evidence must invalidate stale generated content");

console.log("structured Resume Builder tests passed");
